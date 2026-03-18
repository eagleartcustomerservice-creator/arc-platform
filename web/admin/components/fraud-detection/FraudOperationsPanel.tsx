'use client';

import { useEffect, useMemo, useState } from 'react';
import { request } from '../../lib/api-client';

type BusyAction = 'scan' | 'load' | null;

interface FraudFlag {
  flagId: string;
  flagType: string;
  severity: string;
  confidence: number;
  recommendedAction: string;
  evidenceData: unknown;
}

interface FraudResult {
  scanId: string;
  masterId: string;
  riskScore: number;
  confidence: number;
  recommendedAction: string;
  scanType: string;
  scannedAt: string;
  scanDurationMs: number | null;
  flags: FraudFlag[];
}

interface FraudOperationsPanelProps {
  selectedMasterId?: string | null;
  onSelectMasterId?: (masterId: string) => void;
  onMutation?: () => void;
}

function asNumber(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function normalizeResult(input: any): FraudResult {
  const flagsRaw = Array.isArray(input?.flags) ? input.flags : [];
  const flags: FraudFlag[] = flagsRaw.map((flag: any, index: number) => ({
    flagId: String(flag?.flagId ?? flag?.flag_id ?? `flag-${index}`),
    flagType: String(flag?.flagType ?? flag?.flag_type ?? 'unknown'),
    severity: String(flag?.severity ?? 'low'),
    confidence: asNumber(flag?.confidence, 0),
    recommendedAction: String(flag?.recommendedAction ?? flag?.recommended_action ?? 'manual_review'),
    evidenceData: flag?.evidenceData ?? flag?.evidence_data ?? null,
  }));

  return {
    scanId: String(input?.scanId ?? input?.scan_id ?? ''),
    masterId: String(input?.masterId ?? input?.master_id ?? ''),
    riskScore: asNumber(input?.riskScore ?? input?.risk_score, 0),
    confidence: asNumber(input?.confidence, 0),
    recommendedAction: String(input?.recommendedAction ?? input?.recommended_action ?? 'review'),
    scanType: String(input?.scanType ?? input?.scan_type ?? 'full'),
    scannedAt: String(input?.scannedAt ?? input?.scanned_at ?? new Date().toISOString()),
    scanDurationMs: input?.scanDurationMs ?? input?.scan_duration_ms ?? null,
    flags,
  };
}

function riskBadgeClass(score: number): string {
  if (score >= 0.7) return 'bg-arc-danger-dim text-arc-danger border-arc-danger';
  if (score >= 0.4) return 'bg-arc-warning-dim text-arc-warning border-arc-warning';
  return 'bg-arc-success-dim text-arc-success border-arc-success';
}

function severityClass(severity: string): string {
  if (severity === 'critical' || severity === 'high') return 'text-arc-danger';
  if (severity === 'medium') return 'text-arc-warning';
  return 'text-arc-success';
}

export function FraudOperationsPanel({
  selectedMasterId,
  onSelectMasterId,
  onMutation,
}: FraudOperationsPanelProps) {
  const [masterId, setMasterId] = useState('');
  const [result, setResult] = useState<FraudResult | null>(null);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = useMemo(() => masterId.trim().length > 0, [masterId]);

  async function runScan() {
    const nextMasterId = masterId.trim();
    if (!nextMasterId) return;

    setBusyAction('scan');
    setError(null);

    try {
      const response = await request<{ ok: boolean; data: any }>('/ops/fraud-detection/scan', {
        method: 'POST',
        body: { master_id: nextMasterId, scan_type: 'full' },
      });

      if (response.ok) {
        const normalized = normalizeResult(response.data);
        setResult(normalized);
        onSelectMasterId?.(normalized.masterId);
        onMutation?.();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run fraud scan');
    } finally {
      setBusyAction(null);
    }
  }

  async function loadLatestResult(nextMasterIdArg?: string) {
    const nextMasterId = (nextMasterIdArg ?? masterId).trim();
    if (!nextMasterId) return;

    setBusyAction('load');
    setError(null);

    try {
      const response = await request<{ ok: boolean; data: any }>(
        `/ops/fraud-detection/results/${encodeURIComponent(nextMasterId)}`,
      );
      if (response.ok) {
        const normalized = normalizeResult(response.data);
        setResult(normalized);
        onSelectMasterId?.(normalized.masterId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load scan result');
    } finally {
      setBusyAction(null);
    }
  }

  useEffect(() => {
    if (!selectedMasterId) return;
    setMasterId(selectedMasterId);
    void loadLatestResult(selectedMasterId);
  }, [selectedMasterId]);

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] border border-arc-border-1">
      <div className="px-6 py-4 border-b border-arc-border-1">
        <h2 className="text-xl font-semibold text-arc-text-1">Scan Operations</h2>
        <p className="text-sm text-arc-text-2 mt-1">Trigger a scan or load the latest fraud analysis by master asset ID.</p>
      </div>

      <div className="p-6 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_auto] gap-3">
          <input
            value={masterId}
            onChange={(event) => setMasterId(event.target.value)}
            placeholder="master_id"
            className="w-full rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 text-arc-text-1 px-3 py-2 font-mono text-sm"
          />
          <button
            type="button"
            onClick={runScan}
            disabled={!canSubmit || busyAction !== null}
            className="px-4 py-2 rounded-[var(--arc-radius-button)] bg-arc-info text-white text-sm font-semibold disabled:opacity-60"
          >
            {busyAction === 'scan' ? 'Scanning...' : 'Run Full Scan'}
          </button>
          <button
            type="button"
            onClick={() => {
              void loadLatestResult();
            }}
            disabled={!canSubmit || busyAction !== null}
            className="px-4 py-2 rounded-[var(--arc-radius-button)] bg-arc-bg-1 border border-arc-border-1 text-arc-text-1 text-sm font-semibold disabled:opacity-60"
          >
            {busyAction === 'load' ? 'Loading...' : 'Load Latest'}
          </button>
        </div>

        {error && (
          <div className="rounded-[var(--arc-radius-button)] border border-arc-danger bg-arc-danger-dim p-3 text-sm text-arc-danger">
            {error}
          </div>
        )}

        {!result ? (
          <div className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 p-4 text-sm text-arc-text-3">
            No result loaded yet.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 p-3">
                <div className="text-xs text-arc-text-3">Master</div>
                <div className="text-sm font-mono text-arc-text-1 truncate">{result.masterId}</div>
              </div>
              <div className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 p-3">
                <div className="text-xs text-arc-text-3">Risk</div>
                <div className="mt-1">
                  <span className={`px-2 py-1 text-xs font-semibold rounded border ${riskBadgeClass(result.riskScore)}`}>
                    {(result.riskScore * 100).toFixed(1)}%
                  </span>
                </div>
              </div>
              <div className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 p-3">
                <div className="text-xs text-arc-text-3">Confidence</div>
                <div className="text-sm text-arc-text-1">{(result.confidence * 100).toFixed(1)}%</div>
              </div>
              <div className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 p-3">
                <div className="text-xs text-arc-text-3">Action</div>
                <div className="text-sm text-arc-text-1 capitalize">{result.recommendedAction.replaceAll('_', ' ')}</div>
              </div>
              <div className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 p-3">
                <div className="text-xs text-arc-text-3">Duration</div>
                <div className="text-sm text-arc-text-1">
                  {typeof result.scanDurationMs === 'number' ? `${result.scanDurationMs}ms` : '—'}
                </div>
              </div>
            </div>

            <div className="rounded-[var(--arc-radius-button)] border border-arc-border-1 bg-arc-bg-1 overflow-hidden">
              <div className="px-4 py-3 border-b border-arc-border-1 flex items-center justify-between">
                <div className="text-sm font-semibold text-arc-text-1">Flags ({result.flags.length})</div>
                <div className="text-xs text-arc-text-3">{new Date(result.scannedAt).toLocaleString()}</div>
              </div>
              {result.flags.length === 0 ? (
                <div className="p-4 text-sm text-arc-text-3">No flags for this scan.</div>
              ) : (
                <div className="divide-y divide-arc-border-1">
                  {result.flags.map((flag) => (
                    <div key={flag.flagId} className="p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm text-arc-text-1 font-medium">{flag.flagType.replaceAll('_', ' ')}</div>
                        <div className="text-xs text-arc-text-3">
                          Confidence {(flag.confidence * 100).toFixed(1)}% • Action {flag.recommendedAction.replaceAll('_', ' ')}
                        </div>
                      </div>
                      <div className={`text-xs font-semibold uppercase ${severityClass(flag.severity)}`}>{flag.severity}</div>
                      <pre className="text-xs text-arc-text-3 bg-arc-bg-2 rounded p-2 overflow-x-auto">
                        {JSON.stringify(flag.evidenceData, null, 2)}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
