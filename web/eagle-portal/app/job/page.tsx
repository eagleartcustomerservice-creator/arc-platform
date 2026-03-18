'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, configureApi } from '@arc/shared/lib/api-client';
import type {
  EagleEfosCreateQcRecordInput,
  EagleEfosExceptionRequest,
  EagleEfosJobPackageStatus,
  EagleEfosJobPackageSummary,
  EagleEfosQcRecord,
} from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const PIPELINE_STEPS: EagleEfosJobPackageStatus[] = [
  'SEALED',
  'VALIDATED',
  'DISPATCHED',
  'PRINTING',
  'QC',
  'CLOSED',
];

const PACKAGE_STATUS_STYLE: Record<EagleEfosJobPackageStatus, string> = {
  SEALED: 'bg-arc-bg-3 text-arc-text-2',
  VALIDATED: 'bg-arc-info-dim text-arc-info',
  DISPATCHED: 'bg-arc-gold-dim text-arc-gold-1',
  PRINTING: 'bg-arc-warning-dim text-arc-warning',
  QC: 'bg-arc-warning-dim text-arc-warning',
  CLOSED: 'bg-arc-success-dim text-arc-success',
  FAILED: 'bg-arc-danger-dim text-arc-danger',
  CANCELED: 'bg-arc-danger-dim text-arc-danger',
};

const EXCEPTION_STATUS_STYLE: Record<string, string> = {
  pending: 'bg-arc-warning-dim text-arc-warning',
  approved: 'bg-arc-info-dim text-arc-info',
  denied: 'bg-arc-danger-dim text-arc-danger',
  applied: 'bg-arc-success-dim text-arc-success',
};

const QC_STYLE: Record<'PASS' | 'FAIL', string> = {
  PASS: 'bg-arc-success-dim text-arc-success',
  FAIL: 'bg-arc-danger-dim text-arc-danger',
};

function stageIndex(status: EagleEfosJobPackageStatus): number {
  const idx = PIPELINE_STEPS.indexOf(status);
  return idx >= 0 ? idx : 0;
}

function stageDotClass(index: number, current: number): string {
  if (index < current) return 'bg-arc-success border-arc-success';
  if (index === current) return 'bg-arc-gold-1 border-arc-gold-1';
  return 'bg-arc-bg-3 border-arc-border-2';
}

function formatStatus(status: string): string {
  return status.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function safeJsonArray(input: string | null): string[] {
  if (!input) return [];
  try {
    const parsed = JSON.parse(input);
    return Array.isArray(parsed) ? parsed.map((value) => String(value)) : [];
  } catch {
    return [];
  }
}

function shortId(value: string, max = 12): string {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function JobDossierInner() {
  const params = useSearchParams();
  const jobId = (params.get('id') || '').trim();
  const requestedVersionRaw = params.get('v');
  const requestedVersionNumber = Number(requestedVersionRaw);
  const requestedVersion = Number.isInteger(requestedVersionNumber) && requestedVersionNumber > 0
    ? requestedVersionNumber
    : null;

  const [packages, setPackages] = useState<EagleEfosJobPackageSummary[]>([]);
  const [qcRecords, setQcRecords] = useState<EagleEfosQcRecord[]>([]);
  const [exceptions, setExceptions] = useState<EagleEfosExceptionRequest[]>([]);
  const [selectedVersion, setSelectedVersion] = useState<number | null>(requestedVersion);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionPending, setActionPending] = useState<string | null>(null);

  const [qcFailReason, setQcFailReason] = useState('');
  const [qcNotes, setQcNotes] = useState('');
  const [exceptionReasonCode, setExceptionReasonCode] = useState('EXC_REPRINT_QC_FAIL');
  const [exceptionDetails, setExceptionDetails] = useState('');

  useEffect(() => {
    setSelectedVersion(requestedVersion);
  }, [requestedVersion, jobId]);

  const fetchData = useCallback(async () => {
    if (!jobId) {
      setPackages([]);
      setQcRecords([]);
      setExceptions([]);
      setError('Missing job id. Open this page with ?id=job_xxx.');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const [pkgRes, qcRes, exceptionRes] = await Promise.all([
        api.adminEagle.listJobPackages({ job_id: jobId, limit: 200 }),
        api.adminEagle.listQcRecords({ job_id: jobId, limit: 200 }),
        api.adminEagle.listExceptionRequests({ job_id: jobId, limit: 200 }),
      ]);

      const sortedPackages = [...(Array.isArray(pkgRes.job_packages) ? pkgRes.job_packages : [])]
        .sort((left, right) => right.job_version - left.job_version);
      setPackages(sortedPackages);
      setQcRecords(Array.isArray(qcRes.records) ? qcRes.records : []);
      setExceptions(Array.isArray(exceptionRes.exceptions) ? exceptionRes.exceptions : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load EFOS job dossier');
    } finally {
      setIsLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (packages.length === 0) {
      setSelectedVersion(null);
      return;
    }

    if (selectedVersion && packages.some((pkg) => pkg.job_version === selectedVersion)) {
      return;
    }

    if (requestedVersion && packages.some((pkg) => pkg.job_version === requestedVersion)) {
      setSelectedVersion(requestedVersion);
      return;
    }

    setSelectedVersion(packages[0]!.job_version);
  }, [packages, selectedVersion, requestedVersion]);

  const jobPackage = useMemo(() => {
    if (!selectedVersion) return null;
    return packages.find((pkg) => pkg.job_version === selectedVersion) ?? null;
  }, [packages, selectedVersion]);

  const qcForVersion = useMemo(() => {
    if (!jobPackage) return [];
    return qcRecords
      .filter((row) => row.job_version === jobPackage.job_version)
      .sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime());
  }, [qcRecords, jobPackage]);

  const latestQc = qcForVersion[0] ?? null;

  const exceptionsForVersion = useMemo(() => {
    if (!jobPackage) return [];
    return exceptions
      .filter((row) => row.job_version === jobPackage.job_version)
      .sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime());
  }, [exceptions, jobPackage]);

  const pendingExceptions = useMemo(
    () => exceptionsForVersion.filter((row) => row.status === 'pending'),
    [exceptionsForVersion],
  );

  async function runAction(actionKey: string, action: () => Promise<void>) {
    setActionPending(actionKey);
    setError(null);
    setNotice(null);
    try {
      await action();
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Action ${actionKey} failed`);
    } finally {
      setActionPending(null);
    }
  }

  async function handleQcSubmit(result: 'PASS' | 'FAIL') {
    if (!jobPackage) return;
    const payload: EagleEfosCreateQcRecordInput = {
      job_id: jobPackage.job_id,
      job_version: jobPackage.job_version,
      printer_id: jobPackage.target_printer_id ?? undefined,
      media_sku: jobPackage.media_sku,
      qc_result: result,
      reason_codes: result === 'FAIL'
        ? (qcFailReason.trim() ? [qcFailReason.trim()] : ['EXC_REPRINT_QC_FAIL'])
        : [],
      notes: qcNotes.trim() || undefined,
    };

    await runAction(`qc_${result.toLowerCase()}`, async () => {
      const response = await api.adminEagle.createQcRecord(payload);
      const autoException = response.auto_exception_request
        ? ` Auto exception ${response.auto_exception_request.exception_id} created.`
        : '';
      setNotice(`QC ${result} recorded for ${jobPackage.job_id} v${jobPackage.job_version}.${autoException}`);
      if (result === 'FAIL') setQcFailReason('');
      setQcNotes('');
    });
  }

  async function handleCreateException() {
    if (!jobPackage) return;
    const reasonCode = exceptionReasonCode.trim();
    if (!reasonCode) {
      setError('Exception reason code is required');
      return;
    }

    await runAction('create_exception', async () => {
      const response = await api.adminEagle.createExceptionRequest({
        job_id: jobPackage.job_id,
        job_version: jobPackage.job_version,
        reason_code: reasonCode,
        details: exceptionDetails.trim()
          ? { notes: exceptionDetails.trim() }
          : { source: 'job_dossier_manual' },
      });
      setNotice(`Exception ${response.exception_request.exception_id} created (${response.exception_request.reason_code}).`);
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
      setNotice(`Exception ${response.exception_request.exception_id} is now ${response.exception_request.status}.`);
    });
  }

  async function handleShipCloseout() {
    if (!jobPackage) return;
    await runAction('ship_closeout', async () => {
      const tracking = `AUTO-${jobPackage.job_id.slice(-6)}-${Date.now().toString().slice(-4)}`;
      const response = await api.adminEagle.shipCloseout({
        job_id: jobPackage.job_id,
        job_version: jobPackage.job_version,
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

  if (isLoading) {
    return (
      <section className="space-y-6" aria-label="Job dossier loading">
        <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">Job Dossier</h1>
        <div className="flex items-center justify-center h-64" role="status">
          <div className="w-8 h-8 rounded-full border-2 border-arc-border-2 border-t-arc-gold-1 animate-spin" />
        </div>
      </section>
    );
  }

  if (!jobId) {
    return (
      <section className="space-y-6" aria-label="Job dossier missing id">
        <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">Job Dossier</h1>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-danger/30 bg-arc-danger-dim px-4 py-3 text-sm text-arc-danger">
          Missing job id query parameter.
        </div>
        <Link href="/fulfillment" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">
          &larr; Back to Fulfillment
        </Link>
      </section>
    );
  }

  if (!jobPackage) {
    return (
      <section className="space-y-6" aria-label="Job dossier not found">
        <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">Job Dossier</h1>
        <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 px-4 py-6 text-sm text-arc-text-3">
          No EFOS job package found for <span className="font-mono">{jobId}</span>.
        </div>
        {error && (
          <div className="rounded-[var(--arc-radius-card)] border border-arc-danger/30 bg-arc-danger-dim px-4 py-3 text-sm text-arc-danger">
            {error}
          </div>
        )}
        <Link href="/fulfillment" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">
          &larr; Back to Fulfillment
        </Link>
      </section>
    );
  }

  const currentStep = stageIndex(jobPackage.status);
  const canSubmitQc = jobPackage.status === 'QC';
  const canCloseout = canSubmitQc && latestQc?.qc_result === 'PASS';
  const isTerminal = jobPackage.status === 'FAILED' || jobPackage.status === 'CANCELED';

  return (
    <div className="space-y-6" aria-label="EFOS Job Dossier">
      <nav className="text-sm text-arc-text-3">
        <Link href="/fulfillment" className="hover:text-arc-text-1 transition-colors">Fulfillment</Link>
        <span className="mx-2">/</span>
        <span className="text-arc-text-2">Job {shortId(jobPackage.job_id, 14)} v{jobPackage.job_version}</span>
      </nav>

      <header className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">
            EFOS Job Dossier
          </h1>
          <p className="text-xs text-arc-text-3 font-mono mt-1">
            {jobPackage.job_id} v{jobPackage.job_version}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`inline-flex px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] text-xs font-medium ${PACKAGE_STATUS_STYLE[jobPackage.status]}`}>
            {formatStatus(jobPackage.status)}
          </span>
          {packages.length > 1 && (
            <select
              value={jobPackage.job_version}
              onChange={(event) => setSelectedVersion(Number(event.target.value))}
              className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] px-3 py-1.5 text-xs text-arc-text-1"
            >
              {packages.map((pkg) => (
                <option key={`${pkg.job_id}::${pkg.job_version}`} value={pkg.job_version}>
                  v{pkg.job_version} ({formatStatus(pkg.status)})
                </option>
              ))}
            </select>
          )}
        </div>
      </header>

      {error && (
        <div className="rounded-[var(--arc-radius-card)] border border-arc-danger/30 bg-arc-danger-dim px-4 py-3 text-sm text-arc-danger">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-[var(--arc-radius-card)] border border-arc-success/30 bg-arc-success-dim px-4 py-3 text-sm text-arc-success">
          {notice}
        </div>
      )}

      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-6">
        <h2 className="text-sm font-semibold text-arc-text-1 mb-5">Pipeline State</h2>
        <div className="flex items-start justify-between relative">
          <div className="absolute top-2.5 left-0 right-0 h-0.5 bg-arc-border-1" />
          {!isTerminal && (
            <div
              className="absolute top-2.5 left-0 h-0.5 bg-arc-gold-1 transition-all duration-500"
              style={{ width: `${(currentStep / (PIPELINE_STEPS.length - 1)) * 100}%` }}
            />
          )}
          {PIPELINE_STEPS.map((step, index) => (
            <div key={step} className="relative flex flex-col items-center z-10 w-16">
              <div className={`w-5 h-5 rounded-full border-2 ${stageDotClass(index, currentStep)}`}>
                {index < currentStep && (
                  <svg className="w-full h-full p-0.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </div>
              <p className={`text-[0.5625rem] mt-1.5 text-center leading-tight ${
                index === currentStep ? 'text-arc-gold-1 font-semibold' : index < currentStep ? 'text-arc-text-2' : 'text-arc-text-3'
              }`}>
                {formatStatus(step)}
              </p>
            </div>
          ))}
        </div>
        {isTerminal && (
          <p className="mt-4 text-xs text-arc-danger">
            This job version is terminal ({formatStatus(jobPackage.status)}). Create/approve an exception reprint for a new immutable version.
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Package Identity</h2>
          <dl className="space-y-2.5">
            <div className="flex justify-between gap-2">
              <dt className="text-sm text-arc-text-3">Idempotency Key</dt>
              <dd className="text-xs text-arc-text-2 font-mono text-right">{jobPackage.idempotency_key}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-sm text-arc-text-3">Site</dt>
              <dd className="text-sm text-arc-text-1">{jobPackage.site_id}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-sm text-arc-text-3">Lane / Class</dt>
              <dd className="text-sm text-arc-text-1">{jobPackage.lane} / {jobPackage.printer_class}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-sm text-arc-text-3">Target Printer</dt>
              <dd className="text-sm text-arc-text-1">{jobPackage.target_printer_id ?? '—'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-sm text-arc-text-3">Media SKU</dt>
              <dd className="text-sm text-arc-text-1">{jobPackage.media_sku}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-sm text-arc-text-3">Preset</dt>
              <dd className="text-xs text-arc-text-2 font-mono text-right">
                {jobPackage.preset_id} v{jobPackage.preset_version}
              </dd>
            </div>
          </dl>
        </div>

        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Integrity + Timing</h2>
          <dl className="space-y-2.5">
            <div className="flex justify-between gap-2">
              <dt className="text-sm text-arc-text-3">Manifest Hash</dt>
              <dd className="text-xs text-arc-text-2 font-mono text-right">{jobPackage.manifest_hash}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-sm text-arc-text-3">Preset Hash</dt>
              <dd className="text-xs text-arc-text-2 font-mono text-right">{jobPackage.preset_hash}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-sm text-arc-text-3">Latest QC</dt>
              <dd className="text-sm text-arc-text-1">{latestQc ? latestQc.qc_result : '—'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-sm text-arc-text-3">Created</dt>
              <dd className="text-xs text-arc-text-2">{new Date(jobPackage.created_at).toLocaleString()}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-sm text-arc-text-3">Updated</dt>
              <dd className="text-xs text-arc-text-2">{new Date(jobPackage.updated_at).toLocaleString()}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5 space-y-4">
        <h2 className="text-sm font-semibold text-arc-text-1">Operator Actions</h2>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => handleQcSubmit('PASS')}
            disabled={!canSubmitQc || actionPending !== null}
            className="px-3 py-2 bg-arc-success-dim text-arc-success text-xs font-semibold rounded-[var(--arc-radius-button)] disabled:opacity-40"
          >
            {actionPending === 'qc_pass' ? 'Submitting PASS...' : 'Submit QC PASS'}
          </button>
          <button
            onClick={() => handleQcSubmit('FAIL')}
            disabled={!canSubmitQc || actionPending !== null}
            className="px-3 py-2 bg-arc-danger-dim text-arc-danger text-xs font-semibold rounded-[var(--arc-radius-button)] disabled:opacity-40"
          >
            {actionPending === 'qc_fail' ? 'Submitting FAIL...' : 'Submit QC FAIL'}
          </button>
          <button
            onClick={handleShipCloseout}
            disabled={!canCloseout || actionPending !== null}
            className="px-3 py-2 bg-arc-gold-dim text-arc-gold-1 text-xs font-semibold rounded-[var(--arc-radius-button)] disabled:opacity-40"
          >
            {actionPending === 'ship_closeout' ? 'Closing...' : 'Ship Closeout'}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-arc-text-3 mb-1">QC Fail Reason Code</label>
            <input
              type="text"
              value={qcFailReason}
              onChange={(event) => setQcFailReason(event.target.value)}
              placeholder="EXC_REPRINT_QC_FAIL"
              className="w-full bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1"
            />
          </div>
          <div>
            <label className="block text-[11px] uppercase tracking-wider text-arc-text-3 mb-1">QC Notes</label>
            <input
              type="text"
              value={qcNotes}
              onChange={(event) => setQcNotes(event.target.value)}
              placeholder="Operator notes"
              className="w-full bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1"
            />
          </div>
        </div>

        <div className="border-t border-arc-border-1 pt-4 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3">Create Exception Request</h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <input
              type="text"
              value={exceptionReasonCode}
              onChange={(event) => setExceptionReasonCode(event.target.value)}
              className="w-full bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1 font-mono"
              placeholder="EXC_MEDIA_MISMATCH"
            />
            <input
              type="text"
              value={exceptionDetails}
              onChange={(event) => setExceptionDetails(event.target.value)}
              className="w-full bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1"
              placeholder="Notes / evidence summary"
            />
          </div>
          <button
            onClick={handleCreateException}
            disabled={actionPending !== null}
            className="px-3 py-2 bg-arc-bg-3 text-arc-text-1 text-xs font-semibold rounded-[var(--arc-radius-button)] border border-arc-border-1 disabled:opacity-40"
          >
            {actionPending === 'create_exception' ? 'Creating...' : 'Create Exception'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] overflow-hidden">
          <div className="px-4 py-3 border-b border-arc-border-1">
            <h2 className="text-sm font-semibold text-arc-text-1">QC Records (v{jobPackage.job_version})</h2>
          </div>
          <div className="max-h-[360px] overflow-y-auto">
            {qcForVersion.length === 0 ? (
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
                  {qcForVersion.map((row) => (
                    <tr key={row.qc_record_id} className="border-b border-arc-border-1/40 last:border-b-0">
                      <td className="px-4 py-2">
                        <span className={`inline-flex px-2 py-0.5 rounded-[var(--arc-radius-pill)] text-xs font-medium ${QC_STYLE[row.qc_result]}`}>
                          {row.qc_result}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-xs text-arc-text-2">{row.operator_id ?? '—'}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-2">{row.printer_id ?? '—'}</td>
                      <td className="px-4 py-2 text-xs text-arc-text-2">
                        {safeJsonArray(row.reason_codes_json).join(', ') || '—'}
                      </td>
                      <td className="px-4 py-2 text-xs text-arc-text-3">{new Date(row.created_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] overflow-hidden">
          <div className="px-4 py-3 border-b border-arc-border-1">
            <h2 className="text-sm font-semibold text-arc-text-1">Exceptions (v{jobPackage.job_version})</h2>
          </div>
          <div className="max-h-[360px] overflow-y-auto">
            {exceptionsForVersion.length === 0 ? (
              <p className="px-4 py-6 text-sm text-arc-text-3">No exceptions for this version.</p>
            ) : (
              <div className="divide-y divide-arc-border-1/50">
                {exceptionsForVersion.map((row) => (
                  <div key={row.exception_id} className="px-4 py-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs text-arc-text-1 font-mono">{row.reason_code}</div>
                      <span className={`inline-flex px-2 py-0.5 rounded-[var(--arc-radius-pill)] text-[11px] font-medium ${EXCEPTION_STATUS_STYLE[row.status] ?? 'bg-arc-bg-3 text-arc-text-2'}`}>
                        {formatStatus(row.status)}
                      </span>
                    </div>
                    <p className="text-[11px] text-arc-text-3">
                      {shortId(row.exception_id, 20)} · {new Date(row.created_at).toLocaleString()}
                    </p>
                    {row.status === 'pending' && (
                      <div className="flex flex-wrap gap-2 pt-1">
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

      {pendingExceptions.length > 0 && (
        <div className="rounded-[var(--arc-radius-card)] border border-arc-warning/30 bg-arc-warning-dim px-4 py-3 text-sm text-arc-warning">
          {pendingExceptions.length} pending exception{pendingExceptions.length === 1 ? '' : 's'} must be resolved before deterministic closeout.
        </div>
      )}
    </div>
  );
}

export default function JobDossierPage() {
  return (
    <Suspense
      fallback={(
        <div className="flex items-center justify-center h-64" role="status">
          <div className="w-8 h-8 rounded-full border-2 border-arc-border-2 border-t-arc-gold-1 animate-spin" />
        </div>
      )}
    >
      <JobDossierInner />
    </Suspense>
  );
}
