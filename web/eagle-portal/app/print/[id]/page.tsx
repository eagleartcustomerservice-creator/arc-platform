'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import type {
  EagleEfosCreateQcRecordInput,
  EagleEfosExceptionRequest,
  EagleEfosJobPackageSummary,
  EagleEfosPipelineArtifact,
  EagleEfosPipelineStageRun,
  EagleEfosPipelineState,
  EagleEfosQcRecord,
  EfosRipJob,
} from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const STAGE_ORDER = [
  'JOB_100_PACKAGE_PULL',
  'JOB_110_VALIDATE_AND_LOCK',
  'JOB_120_RENDER_DERIVATIVE',
  'JOB_130_RIP_SPOOL',
  'JOB_140_PRINT_DISPATCH',
  'JOB_150_TELEMETRY_CORRELATE',
  'JOB_160_QC_GATE',
  'JOB_170_SHIP_CLOSEOUT',
] as const;

const PACKAGE_STATUS_STYLE: Record<string, string> = {
  SEALED: 'bg-arc-bg-3 text-arc-text-2',
  VALIDATED: 'bg-arc-info-dim text-arc-info',
  DISPATCHED: 'bg-arc-gold-dim text-arc-gold-1',
  PRINTING: 'bg-arc-warning-dim text-arc-warning',
  QC: 'bg-arc-warning-dim text-arc-warning',
  CLOSED: 'bg-arc-success-dim text-arc-success',
  FAILED: 'bg-arc-danger-dim text-arc-danger',
  CANCELED: 'bg-arc-danger-dim text-arc-danger',
};

const STAGE_STATUS_STYLE: Record<string, string> = {
  started: 'bg-arc-gold-dim text-arc-gold-1',
  succeeded: 'bg-arc-success-dim text-arc-success',
  skipped: 'bg-arc-info-dim text-arc-info',
  failed: 'bg-arc-danger-dim text-arc-danger',
};

const EXCEPTION_STATUS_STYLE: Record<string, string> = {
  pending: 'bg-arc-warning-dim text-arc-warning',
  approved: 'bg-arc-info-dim text-arc-info',
  denied: 'bg-arc-danger-dim text-arc-danger',
  applied: 'bg-arc-success-dim text-arc-success',
};

function formatStatus(status: string): string {
  return status.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function sortByNewest<T extends { created_at?: string }>(rows: T[]): T[] {
  return [...rows].sort((left, right) => {
    const leftTs = left.created_at ? new Date(left.created_at).getTime() : 0;
    const rightTs = right.created_at ? new Date(right.created_at).getTime() : 0;
    return rightTs - leftTs;
  });
}

function safeJsonArray(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map((row) => String(row)) : [];
  } catch {
    return [];
  }
}

function parseJsonObject(value: string | null): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function shortHash(value: string | null | undefined): string {
  if (!value) return '—';
  return value.length > 18 ? `${value.slice(0, 18)}…` : value;
}

function prettyStage(stageName: string): string {
  return stageName
    .replace(/^JOB_/, '')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

// ── RIP Engine Details Panel ────────────────────────────────────────

function RipDetailsPanel({ stages }: { stages: EagleEfosPipelineStageRun[] }) {
  const [ripJob, setRipJob] = useState<EfosRipJob | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);

  // Find JOB_130_RIP_SPOOL stage
  const ripStage = stages.find((s) => s.stage_name === 'JOB_130_RIP_SPOOL');
  const ripJobId = (() => {
    if (!ripStage?.output_json) return null;
    try {
      const output = JSON.parse(ripStage.output_json);
      return output?.rip_job_id ?? output?.efos_job_id ?? null;
    } catch {
      return null;
    }
  })();

  useEffect(() => {
    if (!ripJobId || !expanded) return;
    setLoading(true);
    api.efosRip.getJob(ripJobId)
      .then((res) => setRipJob(res.job))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [ripJobId, expanded]);

  // Don't render if no RIP stage exists
  if (!ripStage) return null;

  const RIP_STATUS_COLORS: Record<string, string> = {
    queued: 'bg-amber-500/10 text-amber-400',
    claimed: 'bg-blue-500/10 text-blue-400',
    completed: 'bg-arc-success-dim text-arc-success',
    failed: 'bg-arc-danger-dim text-arc-danger',
  };

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 overflow-hidden">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-arc-bg-3/30 transition-colors"
      >
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-arc-text-1">RIP Engine Details</h2>
          <span className={`inline-flex px-2 py-0.5 rounded-[var(--arc-radius-pill)] text-[11px] font-medium ${
            ripStage.status === 'succeeded' ? 'bg-arc-success-dim text-arc-success' :
            ripStage.status === 'failed' ? 'bg-arc-danger-dim text-arc-danger' :
            ripStage.status === 'started' ? 'bg-arc-gold-dim text-arc-gold-1' :
            'bg-arc-bg-3 text-arc-text-2'
          }`}>
            {formatStatus(ripStage.status)}
          </span>
        </div>
        <span className="text-xs text-arc-text-3">{expanded ? '▲' : '▼'}</span>
      </button>

      {expanded && (
        <div className="px-4 pb-4 border-t border-arc-border-1/50 pt-3 space-y-3">
          {loading ? (
            <p className="text-xs text-arc-text-3 animate-pulse">Loading RIP job details...</p>
          ) : ripJob ? (
            <>
              {/* RIP Job summary */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <span className="text-[11px] text-arc-text-3">RIP Job</span>
                  <p className="text-xs font-mono mt-0.5">
                    <Link href={`/rip/${ripJob.job_id}`} className="text-[var(--arc-gold-1)] hover:underline">
                      {ripJob.job_id.slice(0, 12)}...
                    </Link>
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-arc-text-3">Status</span>
                  <p className="mt-0.5">
                    <span className={`inline-flex px-2 py-0.5 rounded-[var(--arc-radius-pill)] text-[11px] font-medium ${
                      RIP_STATUS_COLORS[ripJob.status] ?? 'bg-purple-500/10 text-purple-400'
                    }`}>
                      {ripJob.status}
                    </span>
                  </p>
                </div>
                <div>
                  <span className="text-[11px] text-arc-text-3">DPI</span>
                  <p className="text-xs text-arc-text-2 mt-0.5 tabular-nums">{ripJob.dpi_x} &times; {ripJob.dpi_y}</p>
                </div>
                <div>
                  <span className="text-[11px] text-arc-text-3">CUPS Job</span>
                  <p className="text-xs font-mono text-arc-text-2 mt-0.5">{ripJob.transport_job_id ?? '—'}</p>
                </div>
              </div>

              {/* Color pipeline summary */}
              <div className="rounded-lg bg-arc-bg-3/50 px-3 py-2">
                <p className="text-[10px] text-arc-text-3 uppercase tracking-wider mb-1.5">Color Pipeline</p>
                <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                  <span className="text-arc-text-2">Source</span>
                  <span className="text-arc-text-3">&rarr;</span>
                  <span className="px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-400 text-[10px]">
                    {ripJob.normalization_intent?.replace(/_/g, ' ') ?? 'rel. colorimetric'}
                  </span>
                  <span className="text-arc-text-3">&rarr;</span>
                  <span className="px-1.5 py-0.5 rounded bg-[var(--arc-gold-1)]/10 text-[var(--arc-gold-1)] text-[10px]">AdobeRGB</span>
                  <span className="text-arc-text-3">&rarr;</span>
                  <span className="px-1.5 py-0.5 rounded bg-green-500/10 text-green-400 text-[10px]">
                    {ripJob.output_intent?.replace(/_/g, ' ') ?? 'rel. colorimetric'}
                  </span>
                  <span className="text-arc-text-3">&rarr;</span>
                  <span className="text-arc-text-2">Device ICC</span>
                </div>
              </div>

              {/* Link to full details */}
              <Link
                href={`/rip/${ripJob.job_id}`}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--arc-gold-1)] hover:underline"
              >
                View Full RIP Details &rarr;
              </Link>
            </>
          ) : ripJobId ? (
            <p className="text-xs text-arc-text-3">RIP job <span className="font-mono">{ripJobId}</span> not found</p>
          ) : (
            <p className="text-xs text-arc-text-3">RIP stage output does not reference an EFOS RIP job ID</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function PrintPipelineDossierPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const jobId = String(params.id ?? '').trim();

  const queryVersion = Number(searchParams.get('v'));
  const requestedVersion = Number.isInteger(queryVersion) && queryVersion > 0 ? queryVersion : null;

  const [packages, setPackages] = useState<EagleEfosJobPackageSummary[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<number | null>(requestedVersion);
  const [pipelineState, setPipelineState] = useState<EagleEfosPipelineState | null>(null);
  const [qcRecords, setQcRecords] = useState<EagleEfosQcRecord[]>([]);
  const [exceptions, setExceptions] = useState<EagleEfosExceptionRequest[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionPending, setActionPending] = useState<string | null>(null);

  const [qcFailReasonCode, setQcFailReasonCode] = useState('EXC_REPRINT_QC_FAIL');
  const [qcNotes, setQcNotes] = useState('');
  const [exceptionReasonCode, setExceptionReasonCode] = useState('EXC_MEDIA_MISMATCH');
  const [exceptionDetails, setExceptionDetails] = useState('');

  useEffect(() => {
    setSelectedVersion(requestedVersion);
  }, [requestedVersion, jobId]);

  const loadPackages = useCallback(async (): Promise<EagleEfosJobPackageSummary[]> => {
    const pkgRes = await api.adminEagle.listJobPackages({ job_id: jobId, limit: 200 });
    const rows = [...(Array.isArray(pkgRes.job_packages) ? pkgRes.job_packages : [])]
      .sort((left, right) => right.job_version - left.job_version);
    setPackages(rows);
    return rows;
  }, [jobId]);

  const loadVersionData = useCallback(async (version: number) => {
    const [pipelineRes, qcRes, exceptionRes] = await Promise.all([
      api.adminEagle.getPipelineState(jobId, version),
      api.adminEagle.listQcRecords({ job_id: jobId, job_version: version, limit: 200 }),
      api.adminEagle.listExceptionRequests({ job_id: jobId, job_version: version, limit: 200 }),
    ]);
    setPipelineState(pipelineRes);
    setQcRecords(sortByNewest(Array.isArray(qcRes.records) ? qcRes.records : []));
    setExceptions(sortByNewest(Array.isArray(exceptionRes.exceptions) ? exceptionRes.exceptions : []));
  }, [jobId]);

  const refreshAll = useCallback(async () => {
    if (!jobId) {
      setError('Missing job id.');
      setIsLoading(false);
      return;
    }
    setError(null);
    try {
      const packageRows = await loadPackages();
      if (packageRows.length === 0) {
        setPipelineState(null);
        setQcRecords([]);
        setExceptions([]);
        setSelectedVersion(null);
        return;
      }
      const preferredVersion = (
        (selectedVersion && packageRows.some((pkg) => pkg.job_version === selectedVersion) && selectedVersion)
        || (requestedVersion && packageRows.some((pkg) => pkg.job_version === requestedVersion) && requestedVersion)
        || packageRows[0]!.job_version
      );
      setSelectedVersion(preferredVersion);
      await loadVersionData(preferredVersion);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load EFOS pipeline dossier');
    } finally {
      setIsLoading(false);
    }
  }, [jobId, loadPackages, loadVersionData, requestedVersion, selectedVersion]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (!selectedVersion || isLoading) return;
    setIsRefreshing(true);
    setError(null);
    loadVersionData(selectedVersion)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load selected version'))
      .finally(() => setIsRefreshing(false));
  }, [selectedVersion, loadVersionData, isLoading]);

  const currentPackage = useMemo(() => {
    if (!selectedVersion) return null;
    return packages.find((pkg) => pkg.job_version === selectedVersion) ?? null;
  }, [packages, selectedVersion]);

  const latestQc = qcRecords[0] ?? null;
  const pendingExceptions = useMemo(() => exceptions.filter((row) => row.status === 'pending'), [exceptions]);

  const stageByName = useMemo(() => {
    const map = new Map<string, EagleEfosPipelineStageRun>();
    const sorted = [...(pipelineState?.stages ?? [])].sort((left, right) => {
      if (left.stage_name === right.stage_name) {
        if (left.attempt_no === right.attempt_no) {
          return new Date(right.created_at).getTime() - new Date(left.created_at).getTime();
        }
        return right.attempt_no - left.attempt_no;
      }
      return 0;
    });
    for (const row of sorted) {
      if (!map.has(row.stage_name)) {
        map.set(row.stage_name, row);
      }
    }
    return map;
  }, [pipelineState]);

  const orderedStages = useMemo(() => {
    return STAGE_ORDER.map((stageName) => ({
      stageName,
      stageRun: stageByName.get(stageName) ?? null,
    }));
  }, [stageByName]);

  const stageRunsTable = useMemo(() => {
    const rows = [...(pipelineState?.stages ?? [])];
    rows.sort((left, right) => {
      const leftTs = left.started_at ? new Date(left.started_at).getTime() : 0;
      const rightTs = right.started_at ? new Date(right.started_at).getTime() : 0;
      if (rightTs === leftTs) return right.attempt_no - left.attempt_no;
      return rightTs - leftTs;
    });
    return rows;
  }, [pipelineState]);

  const artifactRows = useMemo(() => {
    const rows = [...(pipelineState?.artifacts ?? [])];
    rows.sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime());
    return rows;
  }, [pipelineState]);

  const latestDerivativeArtifact = useMemo(
    () => artifactRows.find((row) => row.artifact_type === 'derivative') ?? null,
    [artifactRows],
  );
  const latestSpoolArtifact = useMemo(
    () => artifactRows.find((row) => row.artifact_type === 'spool') ?? null,
    [artifactRows],
  );
  const dispatchStageRun = stageByName.get('JOB_140_PRINT_DISPATCH') ?? null;
  const dispatchStageOutput = useMemo(
    () => parseJsonObject(dispatchStageRun?.output_json ?? null),
    [dispatchStageRun?.output_json],
  );
  const derivedReservationId = useMemo(() => {
    const stageValue = dispatchStageOutput.reservation_id;
    if (typeof stageValue === 'string' && stageValue.trim().length > 0) {
      return stageValue.trim();
    }
    const summaryReservation = dispatchStageOutput.summary;
    if (summaryReservation && typeof summaryReservation === 'object') {
      const value = (summaryReservation as Record<string, unknown>).reservation_id;
      if (typeof value === 'string' && value.trim().length > 0) {
        return value.trim();
      }
    }
    return null;
  }, [dispatchStageOutput]);
  const derivedSpoolHash = useMemo(() => {
    const direct = dispatchStageOutput.spool_hash;
    if (typeof direct === 'string' && direct.trim().length > 0) {
      return direct.trim();
    }
    const metadata = dispatchStageOutput.metadata;
    if (metadata && typeof metadata === 'object') {
      const metadataSpoolHash = (metadata as Record<string, unknown>).spool_hash;
      if (typeof metadataSpoolHash === 'string' && metadataSpoolHash.trim().length > 0) {
        return metadataSpoolHash.trim();
      }
    }
    if (latestSpoolArtifact?.artifact_hash) {
      return String(latestSpoolArtifact.artifact_hash);
    }
    return null;
  }, [dispatchStageOutput, latestSpoolArtifact?.artifact_hash]);

  async function runAction(actionKey: string, action: () => Promise<void>) {
    setActionPending(actionKey);
    setError(null);
    setNotice(null);
    try {
      await action();
      if (selectedVersion) {
        await loadPackages();
        await loadVersionData(selectedVersion);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : `Action ${actionKey} failed`);
    } finally {
      setActionPending(null);
    }
  }

  async function handleSubmitQc(result: 'PASS' | 'FAIL') {
    if (!currentPackage || !selectedVersion) return;
    const payload: EagleEfosCreateQcRecordInput = {
      job_id: currentPackage.job_id,
      job_version: selectedVersion,
      printer_id: currentPackage.target_printer_id ?? undefined,
      media_sku: currentPackage.media_sku,
      qc_result: result,
      reason_codes: result === 'FAIL' ? [qcFailReasonCode.trim() || 'EXC_REPRINT_QC_FAIL'] : [],
      notes: qcNotes.trim() || undefined,
    };

    await runAction(`qc_${result.toLowerCase()}`, async () => {
      const response = await api.adminEagle.createQcRecord(payload);
      const autoException = response.auto_exception_request
        ? ` Auto exception ${response.auto_exception_request.exception_id} created.`
        : '';
      setNotice(`QC ${result} recorded for ${currentPackage.job_id} v${selectedVersion}.${autoException}`);
      if (result === 'FAIL') setQcFailReasonCode('EXC_REPRINT_QC_FAIL');
      setQcNotes('');
    });
  }

  async function handleCreateException() {
    if (!currentPackage || !selectedVersion) return;
    const reasonCode = exceptionReasonCode.trim();
    if (!reasonCode) {
      setError('Exception reason code is required');
      return;
    }
    await runAction('create_exception', async () => {
      const response = await api.adminEagle.createExceptionRequest({
        job_id: currentPackage.job_id,
        job_version: selectedVersion,
        reason_code: reasonCode,
        details: exceptionDetails.trim() ? { notes: exceptionDetails.trim() } : { source: 'print_pipeline_dossier' },
      });
      setNotice(`Exception ${response.exception_request.exception_id} created.`);
      setExceptionDetails('');
    });
  }

  async function handleResolveException(
    exceptionId: string,
    resolution: 'approved' | 'denied' | 'applied',
    applyReprint = false,
  ) {
    await runAction(`resolve_${exceptionId}_${resolution}`, async () => {
      const response = await api.adminEagle.resolveExceptionRequest(exceptionId, {
        resolution,
        apply_reprint: applyReprint,
      });
      setNotice(`Exception ${response.exception_request.exception_id} set to ${response.exception_request.status}.`);
    });
  }

  async function handleShipCloseout() {
    if (!currentPackage || !selectedVersion) return;
    await runAction('ship_closeout', async () => {
      const tracking = `AUTO-${currentPackage.job_id.slice(-6)}-${Date.now().toString().slice(-4)}`;
      const response = await api.adminEagle.shipCloseout({
        job_id: currentPackage.job_id,
        job_version: selectedVersion,
        tracking_number: tracking,
        carrier: 'manual',
        service_level: 'ground',
      });
      const warningSuffix = response.ship_closeout.warnings.length > 0
        ? ` Warnings: ${response.ship_closeout.warnings.join('; ')}`
        : '';
      setNotice(`Ship closeout completed with tracking ${tracking}.${warningSuffix}`);
    });
  }

  async function handleStagePackagePull() {
    if (!currentPackage || !selectedVersion) return;
    await runAction('stage_package_pull', async () => {
      const manifestUri = `manifest://job/${currentPackage.job_id}/v${selectedVersion}/manifest.json`;
      const response = await api.adminEagle.runWorkerPackagePull({
        job_id: currentPackage.job_id,
        job_version: selectedVersion,
        manifest_uri: manifestUri,
        manifest_hash: currentPackage.manifest_hash,
        manifest_signature: currentPackage.manifest_signature ?? undefined,
        worker_id: 'portal-stage-runner',
      });
      setNotice(
        response.package_pull.completed
          ? `JOB-100 completed (${currentPackage.job_id} v${selectedVersion}).`
          : `JOB-100 incomplete: ${response.package_pull.warnings.join('; ') || 'check stage details'}`,
      );
    });
  }

  async function handleStageValidateLock() {
    if (!currentPackage || !selectedVersion) return;
    await runAction('stage_validate_lock', async () => {
      const response = await api.adminEagle.runWorkerValidateLock({
        job_id: currentPackage.job_id,
        job_version: selectedVersion,
        worker_id: 'portal-stage-runner',
        require_manifest_signature: Boolean(currentPackage.manifest_signature),
      });
      setNotice(
        response.validate_lock.completed
          ? `JOB-110 completed (${currentPackage.job_id} v${selectedVersion}).`
          : `JOB-110 incomplete: ${response.validate_lock.warnings.join('; ') || 'check stage details'}`,
      );
    });
  }

  async function handleStageRenderDerivative() {
    if (!currentPackage || !selectedVersion) return;
    await runAction('stage_render_derivative', async () => {
      const derivativeUri = latestDerivativeArtifact?.artifact_uri
        ? String(latestDerivativeArtifact.artifact_uri)
        : `s3://arc-cache/derivs/${currentPackage.job_id}/v${selectedVersion}/render.tif`;
      const derivativeHash = latestDerivativeArtifact?.artifact_hash
        ? String(latestDerivativeArtifact.artifact_hash)
        : 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
      const response = await api.adminEagle.runWorkerRenderDerivative({
        job_id: currentPackage.job_id,
        job_version: selectedVersion,
        derivative_uri: derivativeUri,
        derivative_hash: derivativeHash,
        worker_id: 'portal-stage-runner',
      });
      setNotice(
        response.render_derivative.completed
          ? `JOB-120 completed (${currentPackage.job_id} v${selectedVersion}).`
          : `JOB-120 incomplete: ${response.render_derivative.warnings.join('; ') || 'check stage details'}`,
      );
    });
  }

  async function handleStageRipSpool() {
    if (!currentPackage || !selectedVersion) return;
    await runAction('stage_rip_spool', async () => {
      const spoolUri = latestSpoolArtifact?.artifact_uri
        ? String(latestSpoolArtifact.artifact_uri)
        : `file:///eagle/cache/spools/${currentPackage.job_id}/v${selectedVersion}/spool.prn`;
      const spoolHash = latestSpoolArtifact?.artifact_hash
        ? String(latestSpoolArtifact.artifact_hash)
        : 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
      const ripLogUri = `file:///eagle/cache/rip-logs/${currentPackage.job_id}/v${selectedVersion}/rip.log`;
      const response = await api.adminEagle.runWorkerRipSpool({
        job_id: currentPackage.job_id,
        job_version: selectedVersion,
        spool_uri: spoolUri,
        spool_hash: spoolHash,
        rip_log_uri: ripLogUri,
        worker_id: 'portal-stage-runner',
      });
      setNotice(
        response.rip_spool.completed
          ? `JOB-130 completed (${currentPackage.job_id} v${selectedVersion}).`
          : `JOB-130 incomplete: ${response.rip_spool.warnings.join('; ') || 'check stage details'}`,
      );
    });
  }

  async function handleStagePrintDispatch() {
    if (!currentPackage || !selectedVersion) return;
    await runAction('stage_print_dispatch', async () => {
      const candidatePrinterId = currentPackage.target_printer_id ?? 'P_AQ64_01';
      const response = await api.adminEagle.runWorkerPrintDispatch({
        job_id: currentPackage.job_id,
        job_version: selectedVersion,
        worker_id: 'portal-stage-runner',
        require_device_sensed_media: false,
        dispatch_metadata: {
          source: 'print_pipeline_dossier',
          spool_hash: derivedSpoolHash,
        },
        printer_snapshot: {
          status: 'READY',
          firmware: 'portal-sim-v1',
        },
        candidates: [
          {
            printer_id: candidatePrinterId,
            status: 'READY',
            queue_depth: 0,
            warning_count_last_n_minutes: 0,
            calibration_age_hours: 1,
          },
        ],
      });

      const summaryReservation = response.print_dispatch.summary?.reservation_id
        ? String(response.print_dispatch.summary.reservation_id)
        : null;
      setNotice(
        response.print_dispatch.dispatched
          ? `JOB-140 completed (reservation ${summaryReservation ?? 'created'}).`
          : `JOB-140 blocked: ${response.print_dispatch.errors.join('; ') || 'check stage details'}`,
      );
    });
  }

  async function handleStageTelemetryCorrelate() {
    if (!currentPackage || !selectedVersion) return;
    await runAction('stage_telemetry_correlate', async () => {
      const spoolHash = derivedSpoolHash ?? 'sha256:portal_telemetry_demo';
      const printerId = currentPackage.target_printer_id ?? undefined;
      const nowIso = new Date().toISOString();

      await api.adminEagle.appendTelemetryEvents({
        job_id: currentPackage.job_id,
        job_version: selectedVersion,
        printer_id: printerId,
        events: [
          {
            type: 'PRINT_STARTED',
            ts: nowIso,
            payload: { source: 'portal_stage_control', spool_hash: spoolHash },
          },
          {
            type: 'PRINT_COMPLETED',
            ts: new Date(Date.now() + 1000).toISOString(),
            payload: { source: 'portal_stage_control', spool_hash: spoolHash },
          },
        ],
      });

      const response = await api.adminEagle.runWorkerTelemetryCorrelate({
        job_id: currentPackage.job_id,
        job_version: selectedVersion,
        reservation_id: derivedReservationId ?? undefined,
        printer_id: printerId,
        spool_hash: spoolHash,
      });

      setNotice(
        response.telemetry_correlation.correlated
          ? `JOB-150 completed (${currentPackage.job_id} v${selectedVersion}).`
          : `JOB-150 incomplete: ${response.telemetry_correlation.warnings.join('; ') || 'check stage details'}`,
      );
    });
  }

  if (isLoading) {
    return (
      <section className="space-y-6">
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-arc-gold-1 border-t-transparent" />
        </div>
      </section>
    );
  }

  if (!currentPackage || !selectedVersion) {
    return (
      <section className="space-y-6">
        <p className="text-arc-text-3">Job package not found for {jobId}.</p>
        <Link href="/print" className="text-arc-gold-1 hover:underline text-sm">&larr; Back to Print Console</Link>
      </section>
    );
  }

  const canSubmitQc = currentPackage.status === 'QC';
  const canCloseout = canSubmitQc && latestQc?.qc_result === 'PASS' && pendingExceptions.length === 0;

  return (
    <section className="space-y-[var(--arc-section-gap)]" aria-label="Print Pipeline Dossier">
      <div className="flex items-center gap-2 text-sm text-arc-text-3">
        <Link href="/print" className="hover:text-arc-text-1 transition-colors">&larr; Print Console</Link>
        <span>/</span>
        <span className="font-mono text-xs text-arc-text-2">{jobId.slice(0, 12)}...</span>
      </div>

      <header className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-arc-text-1 font-display tracking-tight">
              Pipeline Dossier
            </h1>
            <span className={`inline-flex px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] text-xs font-medium ${PACKAGE_STATUS_STYLE[currentPackage.status] ?? 'bg-arc-bg-3 text-arc-text-2'}`}>
              {formatStatus(currentPackage.status)}
            </span>
          </div>
          <p className="mt-1 text-sm text-arc-text-3 font-mono">{jobId}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/job?id=${encodeURIComponent(currentPackage.job_id)}&v=${selectedVersion}`}
            className="px-3 py-1.5 text-xs font-medium rounded-[var(--arc-radius-button)] bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3 transition-colors"
          >
            Open Ops Dossier
          </Link>
          <select
            value={selectedVersion}
            onChange={(event) => setSelectedVersion(Number(event.target.value))}
            className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-3 py-1.5 text-xs text-arc-text-1"
          >
            {packages.map((pkg) => (
              <option key={`${pkg.job_id}::${pkg.job_version}`} value={pkg.job_version}>
                v{pkg.job_version} ({formatStatus(pkg.status)})
              </option>
            ))}
          </select>
        </div>
      </header>

      {error && (
        <div className="px-4 py-3 bg-arc-danger-dim text-arc-danger text-sm rounded-[var(--arc-radius-card)] border border-arc-danger/30">
          {error}
        </div>
      )}
      {notice && (
        <div className="px-4 py-3 bg-arc-info-dim text-arc-info text-sm rounded-[var(--arc-radius-card)] border border-arc-info/30">
          {notice}
        </div>
      )}
      {isRefreshing && (
        <div className="px-4 py-2 bg-arc-bg-2 text-arc-text-3 text-xs rounded-[var(--arc-radius-card)] border border-arc-border-1">
          Refreshing version data...
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 p-4">
          <h2 className="text-sm font-semibold text-arc-text-1">Package Identity</h2>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between gap-3">
              <dt className="text-arc-text-3">Job Version</dt>
              <dd className="text-arc-text-1 font-mono">v{selectedVersion}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-arc-text-3">Idempotency</dt>
              <dd className="text-arc-text-2 font-mono">{currentPackage.idempotency_key}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-arc-text-3">Site / Lane</dt>
              <dd className="text-arc-text-1">{currentPackage.site_id} / {currentPackage.lane}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-arc-text-3">Printer Class</dt>
              <dd className="text-arc-text-1">{currentPackage.printer_class}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-arc-text-3">Target Printer</dt>
              <dd className="text-arc-text-1">{currentPackage.target_printer_id ?? '—'}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-arc-text-3">Media SKU</dt>
              <dd className="text-arc-text-1">{currentPackage.media_sku}</dd>
            </div>
          </dl>
        </div>

        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 p-4">
          <h2 className="text-sm font-semibold text-arc-text-1">Integrity + Timing</h2>
          <dl className="mt-3 space-y-2 text-xs">
            <div className="flex justify-between gap-3">
              <dt className="text-arc-text-3">Preset</dt>
              <dd className="text-arc-text-1 font-mono">{currentPackage.preset_id} v{currentPackage.preset_version}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-arc-text-3">Preset Hash</dt>
              <dd className="text-arc-text-2 font-mono">{shortHash(currentPackage.preset_hash)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-arc-text-3">Manifest Hash</dt>
              <dd className="text-arc-text-2 font-mono">{shortHash(currentPackage.manifest_hash)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-arc-text-3">Latest QC</dt>
              <dd className="text-arc-text-1">{latestQc?.qc_result ?? '—'}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-arc-text-3">Created</dt>
              <dd className="text-arc-text-2">{new Date(currentPackage.created_at).toLocaleString()}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-arc-text-3">Updated</dt>
              <dd className="text-arc-text-2">{new Date(currentPackage.updated_at).toLocaleString()}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 p-4">
        <h2 className="text-sm font-semibold text-arc-text-1">Pipeline Stage Map</h2>
        <div className="mt-3 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {orderedStages.map(({ stageName, stageRun }) => (
            <div key={stageName} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 px-3 py-2">
              <p className="text-[11px] uppercase tracking-wide text-arc-text-3">{prettyStage(stageName)}</p>
              {stageRun ? (
                <>
                  <p className={`mt-1 inline-flex px-2 py-0.5 rounded-[var(--arc-radius-pill)] text-[11px] font-medium ${STAGE_STATUS_STYLE[stageRun.status] ?? 'bg-arc-bg-3 text-arc-text-2'}`}>
                    {formatStatus(stageRun.status)}
                  </p>
                  <p className="mt-1 text-[11px] text-arc-text-3">
                    attempt {stageRun.attempt_no} · worker {stageRun.worker_id ?? '—'}
                  </p>
                  {stageRun.error_code && (
                    <p className="mt-1 text-[11px] text-arc-danger">
                      {stageRun.error_code}: {stageRun.error_message ?? 'stage failed'}
                    </p>
                  )}
                </>
              ) : (
                <p className="mt-2 text-[11px] text-arc-text-3">Not started</p>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 p-4 space-y-3">
        <h2 className="text-sm font-semibold text-arc-text-1">Stage Actions</h2>
        <p className="text-xs text-arc-text-3">
          Execute worker stages directly for this immutable job version (v{selectedVersion}).
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleStagePackagePull}
            disabled={actionPending !== null}
            className="px-3 py-1.5 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-arc-bg-3 text-arc-text-1 border border-arc-border-1 disabled:opacity-40"
          >
            {actionPending === 'stage_package_pull' ? 'Running...' : 'Run JOB-100 Pull'}
          </button>
          <button
            onClick={handleStageValidateLock}
            disabled={actionPending !== null}
            className="px-3 py-1.5 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-arc-info-dim text-arc-info disabled:opacity-40"
          >
            {actionPending === 'stage_validate_lock' ? 'Running...' : 'Run JOB-110 Validate'}
          </button>
          <button
            onClick={handleStageRenderDerivative}
            disabled={actionPending !== null}
            className="px-3 py-1.5 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-arc-warning-dim text-arc-warning disabled:opacity-40"
          >
            {actionPending === 'stage_render_derivative' ? 'Running...' : 'Run JOB-120 Render'}
          </button>
          <button
            onClick={handleStageRipSpool}
            disabled={actionPending !== null}
            className="px-3 py-1.5 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 disabled:opacity-40"
          >
            {actionPending === 'stage_rip_spool' ? 'Running...' : 'Run JOB-130 RIP'}
          </button>
          <button
            onClick={handleStagePrintDispatch}
            disabled={actionPending !== null}
            className="px-3 py-1.5 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 disabled:opacity-40"
          >
            {actionPending === 'stage_print_dispatch' ? 'Running...' : 'Run JOB-140 Dispatch'}
          </button>
          <button
            onClick={handleStageTelemetryCorrelate}
            disabled={actionPending !== null}
            className="px-3 py-1.5 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-arc-info-dim text-arc-info disabled:opacity-40"
          >
            {actionPending === 'stage_telemetry_correlate' ? 'Running...' : 'Run JOB-150 Telemetry'}
          </button>
        </div>
      </div>

      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 p-4 space-y-4">
        <h2 className="text-sm font-semibold text-arc-text-1">Operator Actions</h2>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => handleSubmitQc('PASS')}
            disabled={!canSubmitQc || actionPending !== null}
            className="px-3 py-1.5 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-arc-success-dim text-arc-success disabled:opacity-40"
          >
            {actionPending === 'qc_pass' ? 'Submitting PASS...' : 'Submit QC PASS'}
          </button>
          <button
            onClick={() => handleSubmitQc('FAIL')}
            disabled={!canSubmitQc || actionPending !== null}
            className="px-3 py-1.5 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-arc-danger-dim text-arc-danger disabled:opacity-40"
          >
            {actionPending === 'qc_fail' ? 'Submitting FAIL...' : 'Submit QC FAIL'}
          </button>
          <button
            onClick={handleShipCloseout}
            disabled={!canCloseout || actionPending !== null}
            className="px-3 py-1.5 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 disabled:opacity-40"
          >
            {actionPending === 'ship_closeout' ? 'Closing...' : 'Ship Closeout'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] uppercase tracking-wide text-arc-text-3 mb-1">QC Fail Reason Code</label>
            <input
              type="text"
              value={qcFailReasonCode}
              onChange={(event) => setQcFailReasonCode(event.target.value)}
              className="w-full px-3 py-2 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm text-arc-text-1"
            />
          </div>
          <div>
            <label className="block text-[11px] uppercase tracking-wide text-arc-text-3 mb-1">QC Notes</label>
            <input
              type="text"
              value={qcNotes}
              onChange={(event) => setQcNotes(event.target.value)}
              className="w-full px-3 py-2 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm text-arc-text-1"
            />
          </div>
        </div>

        <div className="border-t border-arc-border-1 pt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-arc-text-3">Create Exception</h3>
          <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={exceptionReasonCode}
              onChange={(event) => setExceptionReasonCode(event.target.value)}
              className="w-full px-3 py-2 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm text-arc-text-1 font-mono"
              placeholder="EXC_MEDIA_MISMATCH"
            />
            <input
              type="text"
              value={exceptionDetails}
              onChange={(event) => setExceptionDetails(event.target.value)}
              className="w-full px-3 py-2 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm text-arc-text-1"
              placeholder="Notes / evidence summary"
            />
          </div>
          <button
            onClick={handleCreateException}
            disabled={actionPending !== null}
            className="mt-3 px-3 py-1.5 text-xs font-semibold rounded-[var(--arc-radius-button)] bg-arc-info-dim text-arc-info disabled:opacity-40"
          >
            {actionPending === 'create_exception' ? 'Creating...' : 'Create Exception'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 overflow-hidden">
          <div className="px-4 py-3 border-b border-arc-border-1">
            <h2 className="text-sm font-semibold text-arc-text-1">QC Records (v{selectedVersion})</h2>
          </div>
          <div className="max-h-[320px] overflow-y-auto">
            {qcRecords.length === 0 ? (
              <p className="px-4 py-6 text-sm text-arc-text-3">No QC records for this version.</p>
            ) : (
              <table className="min-w-full">
                <thead>
                  <tr className="border-b border-arc-border-1">
                    {['Result', 'Operator', 'Printer', 'Reason Codes', 'Created'].map((heading) => (
                      <th key={heading} className="px-4 py-2 text-left text-[11px] uppercase tracking-wider text-arc-text-3">{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {qcRecords.map((row) => (
                    <tr key={row.qc_record_id} className="border-b border-arc-border-1/40 last:border-b-0">
                      <td className="px-4 py-2 text-xs text-arc-text-1">{row.qc_result}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-2">{row.operator_id ?? '—'}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-2">{row.printer_id ?? '—'}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-2">{safeJsonArray(row.reason_codes_json).join(', ') || '—'}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-3">{new Date(row.created_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 overflow-hidden">
          <div className="px-4 py-3 border-b border-arc-border-1">
            <h2 className="text-sm font-semibold text-arc-text-1">Exceptions (v{selectedVersion})</h2>
          </div>
          <div className="max-h-[320px] overflow-y-auto">
            {exceptions.length === 0 ? (
              <p className="px-4 py-6 text-sm text-arc-text-3">No exceptions for this version.</p>
            ) : (
              <div className="divide-y divide-arc-border-1/40">
                {exceptions.map((row) => (
                  <div key={row.exception_id} className="px-4 py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-arc-text-1 font-mono">{row.reason_code}</span>
                      <span className={`inline-flex px-2 py-0.5 rounded-[var(--arc-radius-pill)] text-[11px] font-medium ${EXCEPTION_STATUS_STYLE[row.status] ?? 'bg-arc-bg-3 text-arc-text-2'}`}>
                        {formatStatus(row.status)}
                      </span>
                    </div>
                    <p className="text-[11px] text-arc-text-3">
                      {row.exception_id.slice(0, 16)}... · {new Date(row.created_at).toLocaleString()}
                    </p>
                    {row.status === 'pending' && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => handleResolveException(row.exception_id, 'approved')}
                          disabled={actionPending !== null}
                          className="px-2.5 py-1 text-[11px] font-medium rounded-[var(--arc-radius-button)] bg-arc-info-dim text-arc-info disabled:opacity-40"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => handleResolveException(row.exception_id, 'denied')}
                          disabled={actionPending !== null}
                          className="px-2.5 py-1 text-[11px] font-medium rounded-[var(--arc-radius-button)] bg-arc-danger-dim text-arc-danger disabled:opacity-40"
                        >
                          Deny
                        </button>
                        <button
                          onClick={() => handleResolveException(row.exception_id, 'applied', true)}
                          disabled={actionPending !== null}
                          className="px-2.5 py-1 text-[11px] font-medium rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 disabled:opacity-40"
                        >
                          Apply + Reprint
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── RIP Engine Details (when JOB_130 is reached) ─────────────── */}
      <RipDetailsPanel stages={pipelineState?.stages ?? []} />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 overflow-hidden">
          <div className="px-4 py-3 border-b border-arc-border-1">
            <h2 className="text-sm font-semibold text-arc-text-1">Stage Runs</h2>
          </div>
          <div className="max-h-[360px] overflow-y-auto">
            {stageRunsTable.length === 0 ? (
              <p className="px-4 py-6 text-sm text-arc-text-3">No stage runs recorded yet.</p>
            ) : (
              <table className="min-w-full">
                <thead>
                  <tr className="border-b border-arc-border-1">
                    {['Stage', 'Status', 'Attempt', 'Worker', 'Started', 'Error'].map((heading) => (
                      <th key={heading} className="px-4 py-2 text-left text-[11px] uppercase tracking-wider text-arc-text-3">{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {stageRunsTable.map((row) => (
                    <tr key={row.stage_run_id} className="border-b border-arc-border-1/40 last:border-b-0">
                      <td className="px-4 py-2 text-xs text-arc-text-1">{prettyStage(row.stage_name)}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-2">{formatStatus(row.status)}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-2">{row.attempt_no}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-2">{row.worker_id ?? '—'}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-3">{new Date(row.started_at).toLocaleString()}</td>
                      <td className="px-4 py-2 text-xs text-arc-danger">{row.error_code ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 overflow-hidden">
          <div className="px-4 py-3 border-b border-arc-border-1">
            <h2 className="text-sm font-semibold text-arc-text-1">Artifacts</h2>
          </div>
          <div className="max-h-[360px] overflow-y-auto">
            {artifactRows.length === 0 ? (
              <p className="px-4 py-6 text-sm text-arc-text-3">No artifacts recorded yet.</p>
            ) : (
              <table className="min-w-full">
                <thead>
                  <tr className="border-b border-arc-border-1">
                    {['Type', 'Stage', 'URI', 'Hash', 'Created'].map((heading) => (
                      <th key={heading} className="px-4 py-2 text-left text-[11px] uppercase tracking-wider text-arc-text-3">{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {artifactRows.map((row: EagleEfosPipelineArtifact) => (
                    <tr key={row.artifact_id} className="border-b border-arc-border-1/40 last:border-b-0">
                      <td className="px-4 py-2 text-xs text-arc-text-1">{row.artifact_type}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-2">{prettyStage(row.stage_name)}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-2 font-mono">{shortHash(row.artifact_uri)}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-2 font-mono">{shortHash(row.artifact_hash)}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-3">{new Date(row.created_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
