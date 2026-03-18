'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, configureApi } from '@arc/shared/lib/api-client';
import type {
  EagleEfosCreateQcRecordInput,
  EagleEfosExceptionRequest,
  EagleEfosJobPackageSummary,
  EagleEfosQcRecord,
} from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const QC_RESULT_STYLE: Record<'PASS' | 'FAIL', string> = {
  PASS: 'bg-arc-success-dim text-arc-success',
  FAIL: 'bg-arc-danger-dim text-arc-danger',
};

const EXCEPTION_STATUS_STYLE: Record<string, string> = {
  pending: 'bg-arc-warning-dim text-arc-warning',
  approved: 'bg-arc-info-dim text-arc-info',
  denied: 'bg-arc-danger-dim text-arc-danger',
  applied: 'bg-arc-success-dim text-arc-success',
};

function safeJsonArray(input: string | null): string[] {
  if (!input) return [];
  try {
    const parsed = JSON.parse(input);
    if (Array.isArray(parsed)) {
      return parsed.map((row) => String(row)).filter((row) => row.length > 0);
    }
    return [];
  } catch {
    return [];
  }
}

function shortId(value: string): string {
  if (!value) return '—';
  return value.length > 12 ? `${value.slice(0, 12)}…` : value;
}

export default function EagleQcPage() {
  const [records, setRecords] = useState<EagleEfosQcRecord[]>([]);
  const [exceptions, setExceptions] = useState<EagleEfosExceptionRequest[]>([]);
  const [pendingPackages, setPendingPackages] = useState<EagleEfosJobPackageSummary[]>([]);
  const [selectedPackageKey, setSelectedPackageKey] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resolvingExceptionId, setResolvingExceptionId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'records' | 'exceptions'>('records');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [jobId, setJobId] = useState('');
  const [jobVersion, setJobVersion] = useState(1);
  const [printerId, setPrinterId] = useState('');
  const [mediaSku, setMediaSku] = useState('');
  const [qcResult, setQcResult] = useState<'PASS' | 'FAIL'>('PASS');
  const [reasonCodes, setReasonCodes] = useState('');
  const [notes, setNotes] = useState('');

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [qcRes, exceptionRes, packageRes] = await Promise.all([
        api.adminEagle.listQcRecords({ limit: 100 }),
        api.adminEagle.listExceptionRequests({ limit: 100 }),
        api.adminEagle.listJobPackages({ status: 'QC', limit: 200 }),
      ]);
      setRecords(Array.isArray(qcRes.records) ? qcRes.records : []);
      setExceptions(Array.isArray(exceptionRes.exceptions) ? exceptionRes.exceptions : []);
      const packages = Array.isArray(packageRes.job_packages) ? packageRes.job_packages : [];
      setPendingPackages(packages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load QC data');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (pendingPackages.length === 0) {
      setSelectedPackageKey('');
      return;
    }
    if (!selectedPackageKey) {
      if (!jobId.trim()) {
        setSelectedPackageKey(`${pendingPackages[0]!.job_id}::${pendingPackages[0]!.job_version}`);
      }
      return;
    }
    const hasCurrent = pendingPackages.some((row) => `${row.job_id}::${row.job_version}` === selectedPackageKey);
    if (!hasCurrent) {
      setSelectedPackageKey(`${pendingPackages[0]!.job_id}::${pendingPackages[0]!.job_version}`);
    }
  }, [pendingPackages, selectedPackageKey, jobId]);

  useEffect(() => {
    if (!selectedPackageKey) return;
    const selected = pendingPackages.find((row) => `${row.job_id}::${row.job_version}` === selectedPackageKey);
    if (!selected) return;
    setJobId(selected.job_id);
    setJobVersion(selected.job_version);
    setPrinterId(selected.target_printer_id ?? '');
    setMediaSku(selected.media_sku);
  }, [selectedPackageKey, pendingPackages]);

  const pendingExceptionCount = useMemo(
    () => exceptions.filter((row) => row.status === 'pending').length,
    [exceptions],
  );
  const passCount = useMemo(
    () => records.filter((row) => row.qc_result === 'PASS').length,
    [records],
  );
  const failCount = useMemo(
    () => records.filter((row) => row.qc_result === 'FAIL').length,
    [records],
  );

  async function handleSubmitQcRecord() {
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const payload: EagleEfosCreateQcRecordInput = {
        job_id: jobId.trim(),
        job_version: Number.isInteger(jobVersion) && jobVersion > 0 ? jobVersion : 1,
        qc_result: qcResult,
        printer_id: printerId.trim() || undefined,
        media_sku: mediaSku.trim() || undefined,
        reason_codes: reasonCodes
          .split(',')
          .map((item) => item.trim())
          .filter((item) => item.length > 0),
        notes: notes.trim() || undefined,
      };

      if (!payload.job_id) {
        throw new Error('job_id is required');
      }

      const result = await api.adminEagle.createQcRecord(payload);
      const autoException = result.auto_exception_request
        ? ` Auto exception ${result.auto_exception_request.exception_id} created.`
        : '';
      setNotice(`QC record submitted for ${payload.job_id} v${payload.job_version}.${autoException}`);
      setReasonCodes('');
      setNotes('');
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit QC record');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResolveException(
    exceptionId: string,
    resolution: 'approved' | 'denied' | 'applied',
    applyReprint = false,
  ) {
    setResolvingExceptionId(exceptionId);
    setError(null);
    setNotice(null);
    try {
      const result = await api.adminEagle.resolveExceptionRequest(exceptionId, {
        resolution,
        apply_reprint: applyReprint,
      });
      setNotice(`Exception ${result.exception_request.exception_id} set to ${result.exception_request.status}.`);
      await fetchData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve exception');
    } finally {
      setResolvingExceptionId(null);
    }
  }

  return (
    <section className="space-y-[var(--arc-section-gap)]" aria-label="EFOS QC Gate">
      <header>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display tracking-tight">
          QC Gate
        </h1>
        <p className="mt-1 text-sm text-arc-text-3">
          EFOS quality records and exception workflow controls
        </p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 text-center">
          <p className="text-2xl font-display font-bold tabular-nums text-arc-text-1">{records.length}</p>
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mt-1">QC Records</p>
        </div>
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 text-center">
          <p className="text-2xl font-display font-bold tabular-nums text-arc-success">{passCount}</p>
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mt-1">Pass</p>
        </div>
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 text-center">
          <p className="text-2xl font-display font-bold tabular-nums text-arc-danger">{failCount}</p>
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mt-1">Fail</p>
        </div>
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 text-center">
          <p className="text-2xl font-display font-bold tabular-nums text-arc-warning">{pendingExceptionCount}</p>
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mt-1">Pending Exceptions</p>
        </div>
      </div>

      <div className="flex gap-1 overflow-x-auto pb-1">
        {[
          { key: 'records', label: 'QC Records' },
          { key: 'exceptions', label: 'Exceptions' },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as 'records' | 'exceptions')}
            className={`px-4 py-2 text-xs font-medium rounded-[var(--arc-radius-pill)] transition-all whitespace-nowrap ${
              activeTab === tab.key
                ? 'bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border'
                : 'text-arc-text-2 hover:bg-arc-bg-3 border border-transparent'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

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

      {isLoading && (
        <div className="flex items-center justify-center h-64" role="status">
          <div className="w-8 h-8 rounded-full border-2 border-arc-border-2 border-t-arc-gold-1 animate-spin" />
        </div>
      )}

      {!isLoading && activeTab === 'records' && (
        <div className="space-y-4">
          <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 p-4">
            <h2 className="text-sm font-semibold text-arc-text-1">Submit QC Result</h2>
            <p className="text-xs text-arc-text-3 mt-1">
              Submit pass/fail outcomes for immutable EFOS job versions.
            </p>
            <div className="mt-4">
              <label htmlFor="pending-package" className="text-xs uppercase tracking-wider text-arc-text-3">
                Pending QC Job Package
              </label>
              <select
                id="pending-package"
                value={selectedPackageKey}
                onChange={(event) => setSelectedPackageKey(event.target.value)}
                className="mt-2 w-full bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1"
              >
                {pendingPackages.length === 0 ? (
                  <option value="">No QC job packages available</option>
                ) : (
                  <>
                    <option value="">Manual entry</option>
                    {pendingPackages.map((pkg) => (
                      <option key={`${pkg.job_id}::${pkg.job_version}`} value={`${pkg.job_id}::${pkg.job_version}`}>
                        {pkg.job_id} v{pkg.job_version} · {pkg.printer_class} · {pkg.media_sku}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
              <input
                value={jobId}
                onChange={(event) => setJobId(event.target.value)}
                placeholder="job_id"
                className="bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1"
              />
              <input
                type="number"
                min={1}
                value={jobVersion}
                onChange={(event) => setJobVersion(Number(event.target.value))}
                placeholder="job_version"
                className="bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1"
              />
              <input
                value={printerId}
                onChange={(event) => setPrinterId(event.target.value)}
                placeholder="printer_id (optional)"
                className="bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1"
              />
              <input
                value={mediaSku}
                onChange={(event) => setMediaSku(event.target.value)}
                placeholder="media_sku (optional)"
                className="bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1"
              />
              <select
                value={qcResult}
                onChange={(event) => setQcResult(event.target.value as 'PASS' | 'FAIL')}
                className="bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1"
              >
                <option value="PASS">PASS</option>
                <option value="FAIL">FAIL</option>
              </select>
              <input
                value={reasonCodes}
                onChange={(event) => setReasonCodes(event.target.value)}
                placeholder="reason_codes CSV (optional)"
                className="bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1"
              />
            </div>
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="notes (optional)"
              className="mt-3 w-full bg-arc-bg-1 border border-arc-border-2 rounded-[var(--arc-radius-button)] px-3 py-2 text-sm text-arc-text-1 min-h-20"
            />
            <div className="mt-3 flex justify-end">
              <button
                onClick={handleSubmitQcRecord}
                disabled={submitting}
                className="px-4 py-2 rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-black text-sm font-semibold hover:bg-arc-gold-2 disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Submit QC Record'}
              </button>
            </div>
          </div>

          <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 shadow-panel overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead>
                  <tr className="border-b border-arc-border-1">
                    {['Job', 'Result', 'Printer', 'Media', 'Reason Codes', 'Created'].map((heading) => (
                      <th
                        key={heading}
                        scope="col"
                        className="px-[var(--arc-card-padding)] py-3 text-left text-[11px] font-semibold uppercase tracking-widest text-arc-text-3"
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {records.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-[var(--arc-card-padding)] py-16 text-center text-sm text-arc-text-3">
                        No QC records found.
                      </td>
                    </tr>
                  ) : (
                    records.map((record, index) => {
                      const reasons = safeJsonArray(record.reason_codes_json);
                      return (
                        <tr
                          key={record.qc_record_id}
                          className={`border-b border-arc-border-1/40 last:border-b-0 ${index % 2 === 1 ? 'bg-arc-bg-1/30' : ''}`}
                        >
                          <td className="px-[var(--arc-card-padding)] py-3 text-sm text-arc-text-1">
                            <Link href={`/print`} className="text-arc-text-2 hover:text-arc-gold-1 transition-colors">
                              {shortId(record.job_id)} v{record.job_version}
                            </Link>
                          </td>
                          <td className="px-[var(--arc-card-padding)] py-3">
                            <span className={`inline-flex px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] text-xs font-medium ${QC_RESULT_STYLE[record.qc_result]}`}>
                              {record.qc_result}
                            </span>
                          </td>
                          <td className="px-[var(--arc-card-padding)] py-3 text-sm text-arc-text-2">{record.printer_id ?? '—'}</td>
                          <td className="px-[var(--arc-card-padding)] py-3 text-sm text-arc-text-2">{record.media_sku ?? '—'}</td>
                          <td className="px-[var(--arc-card-padding)] py-3 text-xs text-arc-text-2">
                            {reasons.length > 0 ? reasons.join(', ') : '—'}
                          </td>
                          <td className="px-[var(--arc-card-padding)] py-3 text-xs text-arc-text-3">
                            {new Date(record.created_at).toLocaleString()}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {!isLoading && activeTab === 'exceptions' && (
        <div className="bg-arc-bg-2 rounded-[var(--arc-radius-panel)] border border-arc-border-1 shadow-panel overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead>
                <tr className="border-b border-arc-border-1">
                  {['Exception', 'Job', 'Reason', 'Status', 'Requested', 'Created', 'Actions'].map((heading, index) => (
                    <th
                      key={heading}
                      scope="col"
                      className={`px-[var(--arc-card-padding)] py-3 text-[11px] font-semibold uppercase tracking-widest text-arc-text-3 ${
                        index === 6 ? 'text-right' : 'text-left'
                      }`}
                    >
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {exceptions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-[var(--arc-card-padding)] py-16 text-center text-sm text-arc-text-3">
                      No exception requests found.
                    </td>
                  </tr>
                ) : (
                  exceptions.map((row, index) => {
                    const isPending = row.status === 'pending';
                    const resolving = resolvingExceptionId === row.exception_id;
                    return (
                      <tr
                        key={row.exception_id}
                        className={`border-b border-arc-border-1/40 last:border-b-0 ${index % 2 === 1 ? 'bg-arc-bg-1/30' : ''}`}
                      >
                        <td className="px-[var(--arc-card-padding)] py-3 text-xs font-mono text-arc-text-2">{shortId(row.exception_id)}</td>
                        <td className="px-[var(--arc-card-padding)] py-3 text-sm text-arc-text-1">{shortId(row.job_id)} v{row.job_version}</td>
                        <td className="px-[var(--arc-card-padding)] py-3 text-sm text-arc-text-2">{row.reason_code}</td>
                        <td className="px-[var(--arc-card-padding)] py-3">
                          <span className={`inline-flex px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] text-xs font-medium ${EXCEPTION_STATUS_STYLE[row.status] ?? 'bg-arc-bg-3 text-arc-text-3'}`}>
                            {row.status}
                          </span>
                        </td>
                        <td className="px-[var(--arc-card-padding)] py-3 text-sm text-arc-text-2">{row.requested_by ?? '—'}</td>
                        <td className="px-[var(--arc-card-padding)] py-3 text-xs text-arc-text-3">{new Date(row.created_at).toLocaleString()}</td>
                        <td className="px-[var(--arc-card-padding)] py-3 text-right">
                          {isPending ? (
                            <div className="inline-flex items-center gap-2">
                              <button
                                onClick={() => handleResolveException(row.exception_id, 'approved')}
                                disabled={resolving}
                                className="px-2.5 py-1 text-xs rounded-[var(--arc-radius-button)] bg-arc-info-dim text-arc-info border border-arc-info/20 disabled:opacity-50"
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => handleResolveException(row.exception_id, 'denied')}
                                disabled={resolving}
                                className="px-2.5 py-1 text-xs rounded-[var(--arc-radius-button)] bg-arc-danger-dim text-arc-danger border border-arc-danger/20 disabled:opacity-50"
                              >
                                Deny
                              </button>
                              <button
                                onClick={() => handleResolveException(row.exception_id, 'applied', true)}
                                disabled={resolving}
                                className="px-2.5 py-1 text-xs rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 border border-arc-gold-border disabled:opacity-50"
                              >
                                Apply+Reprint
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-arc-text-3">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
